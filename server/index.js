const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// PostgreSQL 연결 시도 (연결 정보가 없거나 실패하면 자동으로 메모리 모드로 동작하여 에러 없이 실행됨)
let pool = null;
let useDB = false;

if (process.env.DB_HOST && process.env.DB_PASSWORD) {
  const { Pool } = require('pg');
  pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'chicken_order_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  });
}

let memoryMenus = [
  {
    id: 1,
    name: '황금올리브 후라이드',
    description: '겉은 바삭하고 속은 촉촉한 정통 후라이드 치킨',
    price: 20000,
    image_url: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=500&q=80',
    stock_quantity: 10,
  },
  {
    id: 2,
    name: '매콤달콤 양념치킨',
    description: '특제 양념 소스로 버무려 남녀노소 좋아하는 맛',
    price: 21000,
    image_url: 'https://images.unsplash.com/photo-1562967914-608f82629710?w=500&q=80',
    stock_quantity: 10,
  },
  {
    id: 3,
    name: '단짠 간장마늘치킨',
    description: '알싸한 마늘과 달콤한 간장 소스의 조화',
    price: 21000,
    image_url: 'https://images.unsplash.com/photo-1527477396000-e27163b481c2?w=500&q=80',
    stock_quantity: 10,
  },
];

let memoryOrders = [];
let nextOrderId = 1;

async function initDB() {
  if (!pool) {
    console.log('DB 설정(.env)이 없어 인메모리 모드로 바로 실행됩니다.');
    return;
  }
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS menus (
        id SERIAL PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        price INTEGER NOT NULL,
        image_url VARCHAR(255),
        stock_quantity INTEGER DEFAULT 10
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        items JSONB NOT NULL,
        total_price INTEGER NOT NULL,
        status VARCHAR(50) DEFAULT '주문 접수',
        created_at TIMESTAMP DEFAULT NOW()
      );
    `);
    const { rows } = await pool.query('SELECT COUNT(*) FROM menus');
    if (parseInt(rows[0].count, 10) === 0) {
      await pool.query(`
        INSERT INTO menus (name, description, price, image_url, stock_quantity) VALUES
        ('황금올리브 후라이드', '겉은 바삭하고 속은 촉촉한 정통 후라이드 치킨', 20000, 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?w=500&q=80', 10),
        ('매콤달콤 양념치킨', '특제 양념 소스로 버무려 남녀노소 좋아하는 맛', 21000, 'https://images.unsplash.com/photo-1562967914-608f82629710?w=500&q=80', 10),
        ('단짠 간장마늘치킨', '알싸한 마늘과 달콤한 간장 소스의 조화', 21000, 'https://images.unsplash.com/photo-1527477396000-e27163b481c2?w=500&q=80', 10);
      `);
    }
    useDB = true;
    console.log('PostgreSQL 데이터베이스 연결 성공!');
  } catch (err) {
    useDB = false;
    console.log('PostgreSQL 연결 실패 -> 인메모리 모드로 자동 전환하여 정상 실행됩니다.');
  }
}

app.get('/api/menus', async (req, res) => {
  if (useDB) {
    try {
      const result = await pool.query('SELECT * FROM menus ORDER BY id ASC');
      return res.json(result.rows);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  res.json(memoryMenus);
});

app.patch('/api/menus/:id/stock', async (req, res) => {
  const id = Number(req.params.id);
  const stock = Math.max(0, Number(req.body.stock_quantity));
  if (useDB) {
    try {
      const result = await pool.query(
        'UPDATE menus SET stock_quantity = $1 WHERE id = $2 RETURNING *',
        [stock, id]
      );
      return res.json(result.rows[0]);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  memoryMenus = memoryMenus.map((m) => (m.id === id ? { ...m, stock_quantity: stock } : m));
  res.json(memoryMenus.find((m) => m.id === id));
});

app.get('/api/orders', async (req, res) => {
  if (useDB) {
    try {
      const result = await pool.query('SELECT * FROM orders ORDER BY created_at DESC');
      return res.json(result.rows);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  res.json(memoryOrders);
});

app.post('/api/orders', async (req, res) => {
  const { items, total_price } = req.body;
  if (useDB) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const item of items) {
        const menuRes = await client.query('SELECT stock_quantity, name FROM menus WHERE id = $1', [item.menuId]);
        if (menuRes.rows[0].stock_quantity < item.quantity) {
          throw new Error(`${menuRes.rows[0].name}의 재고가 부족합니다.`);
        }
        await client.query(
          'UPDATE menus SET stock_quantity = stock_quantity - $1 WHERE id = $2',
          [item.quantity, item.menuId]
        );
      }
      const orderRes = await client.query(
        'INSERT INTO orders (items, total_price, status) VALUES ($1, $2, $3) RETURNING *',
        [JSON.stringify(items), total_price, '주문 접수']
      );
      await client.query('COMMIT');
      return res.status(201).json(orderRes.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: err.message });
    } finally {
      client.release();
    }
  }

  for (const item of items) {
    const menu = memoryMenus.find((m) => m.id === item.menuId);
    if (!menu || menu.stock_quantity < item.quantity) {
      return res.status(400).json({ error: `${item.name} 재고가 부족합니다.` });
    }
  }
  for (const item of items) {
    memoryMenus = memoryMenus.map((m) =>
      m.id === item.menuId ? { ...m, stock_quantity: m.stock_quantity - item.quantity } : m
    );
  }
  const newOrder = {
    id: nextOrderId++,
    items,
    total_price,
    status: '주문 접수',
    created_at: new Date().toISOString(),
  };
  memoryOrders = [newOrder, ...memoryOrders];
  res.status(201).json(newOrder);
});

app.patch('/api/orders/:id/status', async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;
  if (useDB) {
    try {
      const result = await pool.query(
        'UPDATE orders SET status = $1 WHERE id = $2 RETURNING *',
        [status, id]
      );
      return res.json(result.rows[0]);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  memoryOrders = memoryOrders.map((o) => (o.id === id ? { ...o, status } : o));
  res.json(memoryOrders.find((o) => o.id === id));
});

app.get('/', (req, res) => {
  res.send('치킨 주문 앱 백엔드 서버 실행 중');
});

app.listen(PORT, async () => {
  console.log(`백엔드 서버가 http://localhost:${PORT} 에서 실행 중입니다.`);
  await initDB();
});
