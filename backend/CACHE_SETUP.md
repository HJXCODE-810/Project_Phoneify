# Public Redis cache

Set `REDIS_URL` in the Render backend service environment to enable caching.
Keep the connection string private. Do not put it in a `VITE_` variable or commit it.
For local development, leave it unset to use MongoDB directly.

Use the connection URL from your Redis provider. `rediss://` enables TLS when
the provider supports it. Redis Cloud Free Essentials does not support TLS,
so use an encrypted service for production connections. See the
[Redis TLS documentation](https://redis.io/docs/latest/operate/rc/security/database-security/tls-ssl/).

| Public endpoint | Cache key | Expiry |
| --- | --- | --- |
| `/api/phones` | `phoneify:public:phones` | 60 seconds |
| `/api/sell/catalog` | `phoneify:public:sell:catalog` | 10 minutes |
| `/api/sell/questions` | `phoneify:public:sell:questions` | 10 minutes |

The API reads MongoDB when Redis is unavailable. Writes invalidate the relevant
keys; inventory changes in transactions invalidate after commit. A missed
invalidation during an outage can leave an entry stale until its expiry.
Checkout and quotes continue to read and validate against MongoDB.

Monitor Redis throughput and bandwidth in the provider dashboard. The free
plan has a limit of 100 operations per second. Cache misses and invalidations
also consume operations. Rotate the database password if it has been shared,
then update `REDIS_URL` and restart the backend.
