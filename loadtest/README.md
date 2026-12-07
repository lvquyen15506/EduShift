# Load test (Locust)

Never point this at production without the owner's explicit approval.

1. Start a production-like stack locally (prod images, `mem_limit`s from deploy/compose.prod.yml, `cpus: 2`).
2. Seed accounts: `docker compose run --rm -v "$PWD/loadtest:/loadtest" api python /loadtest/seed_load.py`
3. Run headless, 1000 users ramping 10/s for 10 minutes:

```
docker run --rm --network host -v "$PWD/loadtest:/mnt/locust" locustio/locust \
  -f /mnt/locust/locustfile.py --host http://localhost:8000 --headless \
  -u 1000 -r 10 -t 10m --csv /mnt/locust/results/run
```

Targets: p95 < 800 ms for reads, error rate < 1%. Results land in `loadtest/results/` (git-ignored).
