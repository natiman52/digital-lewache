# Digital Lewache

Digital Lewache is a platform for exchanging item for item, with no money involved. People can trade one item for another, or offer several items for a single item.

- No money is involved in an exchange.
- The people in a trade can negotiate by adding different items.
- The platform provides the location and the exchange setup so the trade can happen safely.

## Tools

- **Next.js** and **React** for the web app
- **Tailwind CSS** for styling
- **MySQL** for the database
- **Drizzle ORM** and **Drizzle Kit** for the schema and migrations
- **better-auth** for email and password accounts
- **GSAP** with **ScrollTrigger** for scroll animation
- **Three.js**, **React Three Fiber**, and **Drei** for 3D scenes
- **Docker Compose** for the development and production environments

## Run it

Install dependencies from the `digitallewache` folder:

```bash
npm install
```

Copy the environment template and fill in the values:

```bash
cp .env.example .env
cp .env.example .env.local
```

`BETTER_AUTH_SECRET` must be a long random string. You can create one with:

```bash
openssl rand -base64 32
```

`DATABASE_URL` must use the same MySQL user, password, database, and host port as the other variables in that file. Development publishes MySQL on port **3307** so it does not clash with a MySQL server already using 3306.

### Development

Start the app in one command using docker compose:

```bash
docker compose -f docker-compose.dev.yml up
```

Or start the database and the app together, with the app reloading when files change:

```bash
npm run docker:dev
```

Open [http://localhost:3000](http://localhost:3000).

The app applies database migrations when it starts. After you change `src/db/schema.js`, create a new migration and apply it:

```bash
npm run db:generate
npm run db:migrate
```

Stop the development containers with:

```bash
docker compose -f docker-compose.dev.yml down
```

    or 

```bash
npm run docker:dev:down
```

### Production


```bash
docker compose up --build
```

This builds the app image and starts it with MySQL. The site is at [http://localhost:3000](http://localhost:3000). MySQL stays on the Docker network and is not published to your machine. Finally Proxy the port to 80/443

Stop it with:

```bash
docker compose down
```
