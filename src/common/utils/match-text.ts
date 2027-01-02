export type Text = string | number | null | undefined;

export interface Place {
  name: string;
  number?: number | null;
  room?: { name: string } | null;
  section?: { name: string } | null;
}

const MAX_RESULTS = 50;

const simplify = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const placeNames = ({ name, number, room, section }: Place): Text[] => [
  number == null ? name : `${name} ${number}`,
  room?.name,
  section?.name,
];

export function filterByText<T extends { name: string }>(
  items: T[],
  term: string,
  fields: (item: T) => Text[],
): T[] {
  const wanted = simplify(term);

  return items
    .filter((item) =>
      fields(item).some((text) => simplify(`${text ?? ""}`).includes(wanted)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }))
    .slice(0, MAX_RESULTS);
}
