export default async function globalTeardown() {
  const duration = Date.now() - (global.__TEST_START_TIME__ || Date.now());
  console.log(`\n✅ Test suite completed in ${duration}ms\n`);
}
