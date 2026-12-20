# Operations

Running letsgaming.de in production: a homelab, Docker, behind a reverse proxy.

- [deployment](./deployment.md) is configure, build, run, and put TLS in front.
- [analytics](./analytics.md) is turning on visit measurement, what the reverse
  proxy must pass on, the rollup jobs, and a checklist for "no visits are counted".
- [backups](./backups.md) is backing up and restoring the store volume, which is
  the only thing that can't be rebuilt from the repo.
- [troubleshooting](./troubleshooting.md) is the things that go wrong and what
  they mean.
