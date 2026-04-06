const GRID_SIZE = 2;

function snap(value) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

export function normalizeBounds(bounds) {
  return {
    south: Math.min(bounds.south, bounds.north),
    west: Math.min(bounds.west, bounds.east),
    north: Math.max(bounds.south, bounds.north),
    east: Math.max(bounds.west, bounds.east),
  };
}

export function createBoundsKey(bounds, year) {
  return [
    snap(bounds.south),
    snap(bounds.west),
    snap(bounds.north),
    snap(bounds.east),
    year,
  ].join(",");
}

export function boundsOverlapRatio(previousBounds, nextBounds) {
  const overlapWest = Math.max(previousBounds.west, nextBounds.west);
  const overlapSouth = Math.max(previousBounds.south, nextBounds.south);
  const overlapEast = Math.min(previousBounds.east, nextBounds.east);
  const overlapNorth = Math.min(previousBounds.north, nextBounds.north);

  if (overlapWest >= overlapEast || overlapSouth >= overlapNorth) {
    return 0;
  }

  const overlapArea = (overlapEast - overlapWest) * (overlapNorth - overlapSouth);
  const nextArea =
    (nextBounds.east - nextBounds.west) * (nextBounds.north - nextBounds.south);

  if (!nextArea) {
    return 0;
  }

  return overlapArea / nextArea;
}
