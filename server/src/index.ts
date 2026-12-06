import { createDraftServer } from './app';
import { MemoryRepo, MongoRepo, type Repo } from './repo';

const port = Number(process.env.PORT) || 3001;
const origins = (process.env.CLIENT_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter((o) => o && o !== '*'); // empty or "*" → accept any origin

async function main() {
  let repo: Repo;
  if (process.env.MONGODB_URI) {
    repo = await MongoRepo.connect(process.env.MONGODB_URI, process.env.MONGODB_DB || 'lol-draft');
    console.log('Storage: MongoDB');
  } else {
    repo = new MemoryRepo();
    console.warn('Storage: memory (set MONGODB_URI to keep the history permanently)');
  }
  const { http } = createDraftServer({ origins, repo });
  http.listen(port, () => {
    console.log(`Draft server listening on :${port} (CORS: ${origins.length ? origins.join(', ') : 'any origin'})`);
  });
}

main().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
