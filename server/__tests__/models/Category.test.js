const mongoose = require('mongoose');
const Category = require('../../models/Category');

describe('Category Model Test', () => {
  beforeAll(async () => {
    await mongoose.connect(global.__MONGO_URI__);
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Category.deleteMany({});
  });

  it('should create a slug from the name on save', async () => {
    const category = new Category({
      name: 'Deep Learning & NLP',
      description: 'Test Description'
    });

    await category.save();
    expect(category.slug).toBe('deep-learning---nlp');
  });

  it('should update the slug when the name changes on a later save', async () => {
    const category = await Category.create({
      name: 'Computer Vision',
      description: 'Test Description'
    });
    expect(category.slug).toBe('computer-vision');

    category.name = 'Reinforcement Learning';
    await category.save();
    expect(category.slug).toBe('reinforcement-learning');
  });

  it('should validate required fields', async () => {
    const categoryWithoutRequired = new Category({});

    try {
      await categoryWithoutRequired.validate();
      throw new Error('expected validation to fail');
    } catch (error) {
      expect(error.errors.name).toBeDefined();
      expect(error.errors.description).toBeDefined();
    }
  });
});
