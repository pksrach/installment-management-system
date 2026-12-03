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

    for (const name of categoryNames) {
      await client.query(
        'INSERT INTO "item_category" ("id", "name") VALUES (gen_random_uuid(), $1) ON CONFLICT ("name") DO NOTHING',
        [name]
      )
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
