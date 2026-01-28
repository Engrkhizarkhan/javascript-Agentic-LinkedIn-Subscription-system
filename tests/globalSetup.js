export default async function globalSetup() {
  console.log('\n🚀 Starting test suite...');
  
  // Store start time for performance tracking
  global.__TEST_START_TIME__ = Date.now();
  
  // Set environment
  process.env.NODE_ENV = 'test';
}
