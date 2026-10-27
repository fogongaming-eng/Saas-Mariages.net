import { db } from '../lib/db/drizzle';
import { users } from '../lib/db/schema';
import { eq } from 'drizzle-orm';

async function main() {
  const [updated] = await db.update(users)
    .set({ name: 'Axel' })
    .where(eq(users.id, 34))
    .returning({ id: users.id, name: users.name, email: users.email });

  if (!updated) {
    console.error('Aucun utilisateur avec id 34 trouvé.');
    process.exit(1);
  }

  console.log(`UPDATE users SET name = 'Axel' WHERE id = 34;`);
  console.log(`Utilisateur mis à jour : id=${updated.id}, name=${updated.name}, email=${updated.email}`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
