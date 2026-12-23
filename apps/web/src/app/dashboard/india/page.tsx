import type { Metadata } from 'next';
import { CtetAdminConsole } from '../../../components/admin/CtetAdminConsole';

export const metadata: Metadata = {
  title: 'India CTET Admin Console — PaperForge',
  description:
    'Manage CBSE CTET question banks, publish mock papers, bulk-import JSON packs, and monitor candidate attempts.',
};

export default function IndiaAdminDashboardPage() {
  return <CtetAdminConsole />;
}
