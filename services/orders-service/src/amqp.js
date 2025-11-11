
import AmqpConnectionManager from './amqp-connection-manager.js';

export async function createChannel(url, exchange) {
  const connectionManager = new AmqpConnectionManager(url);
  const ch = await connectionManager.createChannel();
  await ch.assertExchange(exchange, 'topic', { durable: true });
  return { conn: connectionManager.getConnection(), ch };
}

