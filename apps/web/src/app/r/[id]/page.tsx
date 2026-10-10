import { RegionClient } from '@/components/region/RegionClient';

export default async function RegionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RegionClient id={id} />;
}
