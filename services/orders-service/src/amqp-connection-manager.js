
import amqplib from 'amqplib';

class AmqpConnectionManager {
  constructor(url, options = {}) {
    this.url = url;
    this.options = {
      retryInterval: options.retryInterval || 2000,
      maxRetries: options.maxRetries || 10,
    };
    this.connection = null;
    this.retries = 0;
  }

  async connect() {
    try {
      this.connection = await amqplib.connect(this.url);
      console.log('[amqp-conn-manager] connected');
      this.retries = 0;

      this.connection.on('close', () => {
        console.error('[amqp-conn-manager] connection closed');
        this.reconnect();
      });

      this.connection.on('error', (err) => {
        console.error('[amqp-conn-manager] connection error', err.message);
      });

      return this.connection;
    } catch (err) {
      console.error('[amqp-conn-manager] connection failed', err.message);
      this.reconnect();
    }
  }

  async reconnect() {
    if (this.retries < this.options.maxRetries) {
      this.retries++;
      console.log(`[amqp-conn-manager] reconnecting... attempt ${this.retries}`);
      setTimeout(() => this.connect(), this.options.retryInterval * this.retries);
    } else {
      console.error('[amqp-conn-manager] max retries reached');
    }
  }

  getConnection() {
    return this.connection;
  }

  async createChannel() {
    if (!this.connection) {
      await this.connect();
    }
    return this.connection.createChannel();
  }

  async close() {
    if (this.connection) {
      await this.connection.close();
    }
  }
}

export default AmqpConnectionManager;
