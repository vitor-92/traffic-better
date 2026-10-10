import { ResultClient } from '@/components/result/ResultClient';

export default async function SimulationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ResultClient id={id} />;
}
