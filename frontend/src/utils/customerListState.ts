type Position = { scroll: number; cursors?: string[] };
const positions = new Map<string, Position>();
let account = "";
export function customerListState(viewer: string, url: string, position?: Position) {
  if (account !== viewer) {
    positions.clear();
    account = viewer;
  }
  if (position) {
    positions.delete(url);
    positions.set(url, position);
    if (positions.size > 20) positions.delete(positions.keys().next().value!);
  }
  return positions.get(url);
}
