
import swaggerJSDoc from 'swagger-jsdoc';

const swaggerDefinition = {
  openapi: '3.0.0',
  info: {
    title: 'Orders Service API',
    version: '1.0.0',
    description: 'API for managing orders',
  },
  servers: [
    {
      url: 'http://localhost:3002',
      description: 'Development server',
    },
  ],
};

const options = {
  swaggerDefinition,
  // Paths to files containing OpenAPI definitions
  apis: ['./src/*.js'],
};

const swaggerSpec = swaggerJSDoc(options);

export default swaggerSpec;
