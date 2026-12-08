import Image from "next/image";

type TournamentLogoProps = {
  tournament: "friendshipcup" | "quadclash100";
  className?: string;
};

const logos = {
  friendshipcup: {
    src: "/friendship-cup-logo.png",
    alt: "Friendship Cup",
  },
  quadclash100: {
    src: "/quadclash100-season2-logo.png",
    alt: "QuadClash 100",
  },
};

export default function TournamentLogo({
  tournament,
  className = "h-24 w-24",
}: TournamentLogoProps) {
  const logo = logos[tournament];

  const image = (
    <Image
      src={logo.src}
      alt={`${logo.alt} logo`}
      width={192}
      height={192}
      className={`object-contain ${className}`}
    />
  );

  return tournament === "quadclash100" ? (
    <span className="inline-flex shrink-0 rounded-2xl border border-white bg-white p-2 shadow-sm">
      {image}
    </span>
  ) : image;
}
