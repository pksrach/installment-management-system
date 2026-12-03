import pg from 'pg'

const { Client } = pg

const categoryNames = [
  'Phone',
  'Computer',
  'Vehicle',
  'Motorcycle',
  'Bike',
  'Other',
]

async function seedCategories() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set')
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL })

  try {
    await client.connect()

    const result = await client.query(
      'SELECT COALESCE(MAX("sort_order"), -1) + 1 AS next_order FROM "item_category"'
    )
    let nextSortOrder = Number(result.rows[0].next_order)

    for (const name of categoryNames) {
      const inserted = await client.query(
        'INSERT INTO "item_category" ("id", "name", "sort_order") VALUES (gen_random_uuid(), $1, $2) ON CONFLICT ("name") DO NOTHING',
        [name, nextSortOrder]
      )
      if (inserted.rowCount) nextSortOrder += 1
    }

    console.log('Default item categories are seeded.')
  } finally {
    await client.end()
  }
}

seedCategories().catch((error) => {
  console.error('Failed to seed item categories:', error)
  process.exitCode = 1
})
