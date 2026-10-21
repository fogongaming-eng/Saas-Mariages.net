'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { requireAdmin } from '@/lib/admin/guard';
import { markContactRead } from '@/lib/admin/service';

export async function markMessageRead(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await markContactRead(db, id);
  revalidatePath('/dashboard/fondateur');
}
