import mysql, { type Pool, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';

const g = globalThis as unknown as { __laPool?: Pool };

export function pool(): Pool {
  if (!g.__laPool) {
    g.__laPool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 4000),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl: process.env.DB_SSL === 'false' ? undefined : { minVersion: 'TLSv1.2', rejectUnauthorized: true },
      waitForConnections: true,
      connectionLimit: 5,
      charset: 'utf8mb4',
      dateStrings: true, // dates come back as plain text, so no timezone surprises
    });
    // Every connection uses Sri Lanka time, like the old site.
    g.__laPool.pool.on('connection', (conn) => {
      conn.query("SET time_zone = '+05:30'");
    });
  }
  return g.__laPool;
}

export async function rows<T = RowDataPacket>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await pool().query<RowDataPacket[]>(sql, params);
  return result as unknown as T[];
}

export async function exec(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await pool().query<ResultSetHeader>(sql, params);
  return result;
}

export type Tx = import('mysql2/promise').PoolConnection;

export async function withTx<T>(fn: (conn: Tx) => Promise<T>): Promise<T> {
  const conn = await pool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  } finally {
    conn.release();
  }
}

export async function txRows<T = RowDataPacket>(conn: Tx, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await conn.query<RowDataPacket[]>(sql, params);
  return result as unknown as T[];
}
