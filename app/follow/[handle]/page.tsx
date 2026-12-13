import FollowExplainerClient from './FollowExplainerClient';

type Props = { params: Promise<{ handle: string }> };

/** Public follow explainer before joining /u/{handle}/community */
export default async function FollowPage({ params }: Props) {
  const { handle } = await params;
  return <FollowExplainerClient handle={handle} />;
}