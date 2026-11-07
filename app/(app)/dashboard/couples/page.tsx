import { permanentRedirect } from 'next/navigation';

/** « Couples » est devenu « Clients » : les anciens liens y mènent. */
export default function OldCouplesPage() {
  permanentRedirect('/dashboard/clients');
}
