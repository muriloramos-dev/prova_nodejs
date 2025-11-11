
import supertest from 'supertest';
import app from './index.js'; // Assuming your express app is exported from index.js

describe('Users Service', () => {
  let request;

  beforeAll(() => {
    request = supertest(app);
  });

  it('should return an array of users on GET /', async () => {
    const response = await request.get('/');
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  it('should create a new user on POST /', async () => {
    const newUser = {
      name: 'John Doe',
      email: 'john.doe@example.com',
    };

    const response = await request.post('/').send(newUser);
    expect(response.status).toBe(201);
    expect(response.body.name).toBe(newUser.name);
    expect(response.body.email).toBe(newUser.email);
  });

  it('should return a single user on GET /:id', async () => {
    // First, create a user to fetch
    const newUser = {
      name: 'Jane Doe',
      email: 'jane.doe@example.com',
    };
    const createdUserResponse = await request.post('/').send(newUser);
    const userId = createdUserResponse.body.id;

    const response = await request.get(`/${userId}`);
    expect(response.status).toBe(200);
    expect(response.body.id).toBe(userId);
    expect(response.body.name).toBe(newUser.name);
  });
});
