import concurrently from 'concurrently'

// Both services stay on loopback. Only FastAPI reads the root .env.
const {result} = concurrently(['npm:api', 'npm:web'], {
  killOthersOn: ['failure','success']
})
await result.catch(events => {
  if (events.some(e => !e.killed && !['SIGINT', 'SIGTERM', 0, 130, 143].includes(e.exitCode))) process.exitCode = 1
})
