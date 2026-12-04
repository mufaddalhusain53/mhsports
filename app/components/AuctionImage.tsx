import Image from "next/image";
import { auctionImageUrl } from "@/lib/auction/image-url";

export default function AuctionImage({
  src,
  alt,
  width,
  height,
  className,
  onError,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  className: string;
  onError?: () => void;
}) {
  const imageUrl = auctionImageUrl(src);
  const isDriveThumbnail = imageUrl.startsWith("https://drive.google.com/thumbnail?");
  return <Image src={imageUrl} alt={alt} width={width} height={height} unoptimized className={className} onError={onError} referrerPolicy={isDriveThumbnail ? "no-referrer" : undefined} />;
}
