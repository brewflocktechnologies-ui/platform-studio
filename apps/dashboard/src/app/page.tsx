import { notFound, redirect } from 'next/navigation';
import { findStudioTenant } from '../server/studio-access';

/** The root opens the Studio. Where the Studio is closed there is no page here. */
export default async function RootPage() {
  if (await findStudioTenant()) redirect('/tenant-ds');
  notFound();
}
