export const cvSections = [
  "education",
  "solo",
  "group",
  "popup",
  "projects",
  "residencies",
  "fellowships",
  "awards",
  "publications",
];
export const cvLabels: Record<string, [string, string]> = {
  education: ["학력", "Education"],
  solo: ["개인전", "Solo Exhibitions"],
  group: ["단체전", "Group Exhibitions"],
  popup: ["팝업 전시", "Pop-up Exhibitions"],
  projects: ["프로젝트", "Projects"],
  residencies: ["레지던시", "Residencies"],
  fellowships: ["펠로십", "Fellowships"],
  awards: ["수상 및 장학", "Awards & Scholarships"],
  publications: ["출판", "Publications"],
};
export function orderedSections(order?: string[]) {
  return [
    ...new Set([
      ...(order || []).filter((s) => cvSections.includes(s)),
      ...cvSections,
    ]),
  ];
}

/** Keep editing fields independent; join only their public presentation. */
export function cvEntryText(
  item: Record<string, string>,
  section: string,
  locale: "ko" | "en",
) {
  const localized = (key: string) =>
    (locale === "en"
      ? item[`${key}_en`]?.trim() || item[key]?.trim()
      : item[key]?.trim() || item[`${key}_en`]?.trim()) || "";
  const primary = ["title", "description", "name", "program"]
    .map(localized)
    .find(Boolean);
  const description = section === "projects" ? localized("description") : "";
  return [
    primary,
    localized("venue"),
    localized("role"),
    localized("organization") || localized("publisher"),
    description !== primary ? description : "",
    localized("location"),
  ]
    .filter(Boolean)
    .join(", ");
}
