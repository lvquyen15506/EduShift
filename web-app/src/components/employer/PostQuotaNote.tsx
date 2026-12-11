import Link from 'next/link';
import { describeQuota, missingPosts, type PostQuota } from './postQuota';

type Props = { id: string; quota: PostQuota; count: number };

/** How many posts this will use. The plans open in a new tab so the typed form is not lost. */
export default function PostQuotaNote({ id, quota, count }: Props) {
  const missing = missingPosts(quota, count) > 0;
  return (
    <div id={id} className={'post-quota' + (missing ? ' is-missing' : '')} aria-live="polite">
      <span>{describeQuota(quota, count)}</span>
      {missing && (
        <Link href="/pricing" target="_blank">
          Mua thêm lượt (mở tab mới)
        </Link>
      )}
    </div>
  );
}
