
import express from 'express';
import morgan from 'morgan';
import fetch from 'node-fetch-retry';
import { PrismaClient } from '@prisma/client';
import CircuitBreaker from 'opossum';
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './swagger.js';
import { createChannel } from './amqp.js';
import { ROUTING_KEYS } from './events.js';

const app = express();
app.use(express.json());
app.use(morgan('dev'));

const prisma = new PrismaClient();
const PORT = process.env.PORT || 3002;
const USERS_BASE_URL = process.env.USERS_BASE_URL || 'http://localhost:3001';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const EXCHANGE = process.env.EXCHANGE || 'app.topic';
const QUEUE = process.env.QUEUE || 'orders.q';
const ROUTING_KEY_USER_CREATED = process.env.ROUTING_KEY_USER_CREATED || ROUTING_KEYS.USER_CREATED;

const circuitBreakerOptions = {
  timeout: 5000, // If our function takes longer than 5 seconds, trigger a failure
  errorThresholdPercentage: 50, // When 50% of requests fail, trip the circuit
  resetTimeout: 30000, // After 30 seconds, try again.
};

const breaker = new CircuitBreaker(async (userId) => {
  const resp = await fetch(`${USERS_BASE_URL}/${userId}`, {
    retry: 3,
    pause: 1000,
    callback: (retry) => {
      console.log(`[orders] retrying request to users-service, attempt ${retry}`);
    },
  });
  if (!resp.ok) {
    throw new Error('User service returned an error');
  }
  return resp.json();
}, circuitBreakerOptions);

breaker.on('open', () => console.log('[orders] circuit breaker opened'));
breaker.on('close', () => console.log('[orders] circuit breaker closed'));
breaker.on('fallback', () => console.log('[orders] circuit breaker fallback'));

let amqp = null;
(async () => {
  try {
    amqp = await createChannel(RABBITMQ_URL, EXCHANGE);
    console.log('[orders] AMQP connected');

    // Bind de fila para consumir eventos user.created
    await amqp.ch.assertQueue(QUEUE, { durable: true });
    await amqp.ch.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY_USER_CREATED);

    amqp.ch.consume(QUEUE, async (msg) => {
      if (!msg) return;
      try {
        const user = JSON.parse(msg.content.toString());
        // Here you might want to do something with the user data, like caching it
        // For now, we'll just log it
        console.log('[orders] consumed event user.created ->', user.id);
        amqp.ch.ack(msg);
      } catch (err) {
        console.error('[orders] consume error:', err.message);
        amqp.ch.nack(msg, false, false); // descarta em caso de erro de parsing (aula: discutir DLQ)
      }
    });
  } catch (err) {
    console.error('[orders] AMQP connection failed:', err.message);
  }
})();

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get('/health', (req, res) => res.json({ ok: true, service: 'orders' }));

/**
 * @swagger
 * /:
 *   get:
 *     summary: Retrieve a list of orders
 *     responses:
 *       200:
 *         description: A list of orders.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Order'
 */
app.get('/', async (req, res) => {
  const orders = await prisma.order.findMany();
  res.json(orders);
});

/**
 * @swagger
 * /:
 *   post:
 *     summary: Create a new order
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/NewOrder'
 *     responses:
 *       201:
 *         description: Created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Order'
 */
app.post('/', async (req, res) => {
  const { userId, productId, quantity } = req.body || {};
  if (!userId || !productId || !quantity) {
    return res.status(400).json({ error: 'userId, productId and quantity are required' });
  }

  // 1) Validação síncrona (HTTP) no Users Service
  try {
    await breaker.fire(userId);
  } catch (err) {
    console.warn('[orders] users-service timeout/failure', err.message);
    return res.status(503).json({ error: 'users-service indisponível' });
  }

  const order = await prisma.order.create({
    data: {
      userId,
      productId,
      quantity,
    },
  });

  // (Opcional) publicar evento order.created
  try {
    if (amqp?.ch) {
      amqp.ch.publish(EXCHANGE, ROUTING_KEYS.ORDER_CREATED, Buffer.from(JSON.stringify(order)), { persistent: true });
      console.log('[orders] published event:', ROUTING_KEYS.ORDER_CREATED, order.id);
    }
  } catch (err) {
    console.error('[orders] publish error:', err.message);
  }

  res.status(201).json(order);
});

/**
 * @swagger
 * components:
 *   schemas:
 *     Order:
 *       type: object
 *       properties:
 *         id:
 *           type: integer
 *         userId:
 *           type: integer
 *         productId:
 *           type: integer
 *         quantity:
 *           type: integer
 *         status:
 *           type: string
 *         createdAt:
 *           type: string
 *           format: date-time
 *     NewOrder:
 *       type: object
 *       properties:
 *         userId:
 *           type: integer
 *         productId:
 *           type: integer
 *         quantity:
 *           type: integer
 */

app.listen(PORT, () => {
  console.log(`[orders] listening on http://localhost:${PORT}`);
  console.log(`[orders] users base url: ${USERS_BASE_URL}`);
});

