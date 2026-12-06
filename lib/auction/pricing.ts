export type AuctionPriceCategory = { id: string; base_price: number };
export type AuctionBidCategory = AuctionPriceCategory & { min_players: number; max_players: number };

type AuctionSoldPlayer = { status: string; sold_team_id: string | null; category_id: string | null };
type AuctionSoldCounts = { counts: Map<string, number>; countsByCategory: Map<string, number> };

export function getAuctionSoldCounts(players: readonly AuctionSoldPlayer[]): AuctionSoldCounts {
  const counts = new Map<string, number>();
  const countsByCategory = new Map<string, number>();
  for (const player of players) {
    if (player.status !== "sold" || !player.sold_team_id) continue;
    counts.set(player.sold_team_id, (counts.get(player.sold_team_id) ?? 0) + 1);
    const key = `${player.sold_team_id}:${player.category_id}`;
    countsByCategory.set(key, (countsByCategory.get(key) ?? 0) + 1);
  }
  return { counts, countsByCategory };
}

export function getAuctionTeamReserve(
  teamId: string,
  categoryId: string | null | undefined,
  categories: readonly AuctionBidCategory[],
  minSquadSize: number,
  soldCounts: AuctionSoldCounts,
) {
  let remainingCategorySlots = 0;
  let reserve = 0;
  const capacities = categories.map((category) => {
    const count = soldCounts.countsByCategory.get(`${teamId}:${category.id}`) ?? 0;
    const currentPlayerSlot = category.id === categoryId ? 1 : 0;
    const remaining = Math.max(category.min_players - count - currentPlayerSlot, 0);
    remainingCategorySlots += remaining;
    reserve += remaining * category.base_price;
    return {
      basePrice: category.base_price,
      slots: Math.max(category.max_players - count - currentPlayerSlot - remaining, 0),
    };
  });
  let extraSlots = Math.max(minSquadSize - (soldCounts.counts.get(teamId) ?? 0) - 1 - remainingCategorySlots, 0);
  for (const category of capacities.sort((left, right) => left.basePrice - right.basePrice)) {
    const slots = Math.min(extraSlots, category.slots);
    reserve += slots * category.basePrice;
    extraSlots -= slots;
    if (!extraSlots) break;
  }
  return extraSlots ? Number.POSITIVE_INFINITY : reserve;
}

export function getAuctionTeamMaxBid(
  team: { id: string; points_remaining: number; rtm_count: number },
  player: { category_id: string | null } | null | undefined,
  categories: readonly AuctionBidCategory[],
  tournament: { base_price: number; min_squad_size: number },
  soldCounts: AuctionSoldCounts,
) {
  const reserve = getAuctionTeamReserve(team.id, player?.category_id, categories, tournament.min_squad_size, soldCounts);
  return Math.max(0, team.points_remaining - reserve + (team.rtm_count ?? 0) * getAuctionBasePrice(player, categories, tournament.base_price));
}

export function isAuctionCategoryFull(
  teamId: string,
  categoryId: string | null | undefined,
  categories: readonly AuctionBidCategory[],
  soldCounts: AuctionSoldCounts,
) {
  const category = categories.find((item) => item.id === categoryId);
  return category ? (soldCounts.countsByCategory.get(`${teamId}:${category.id}`) ?? 0) >= category.max_players : false;
}

export function getAuctionBasePrice(
  player: { category_id: string | null } | null | undefined,
  categories: readonly AuctionPriceCategory[],
  tournamentBasePrice: number,
) {
  return categories.find((category) => category.id === player?.category_id)?.base_price ?? tournamentBasePrice;
}

export function upsertAuctionCategory<T extends AuctionPriceCategory>(categories: T[], category: T): T[] {
  return categories.some((item) => item.id === category.id)
    ? categories.map((item) => item.id === category.id ? category : item)
    : [...categories, category];
}
