// Which dropped files belong to one person, and what can be saved. No DOM, so node can test it.
export const NEW = 'new';

const plainName = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const differ = (a, b) => Boolean(a && b && a !== b);

/** Two patients that can never be one person, even with the same name (a parent and child, say). */
const conflict = (a, b) => differ(a.birthDate, b.birthDate) || differ(a.beneficiaryNumber, b.beneficiaryNumber);

/** The same rule the server uses to suggest a person (number or name), unless the two conflict. */
export function samePatient(a, b) {
  if (conflict(a, b)) return false;
  if (a.beneficiaryNumber && b.beneficiaryNumber) return true;
  return Boolean(a.name && b.name && plainName(a.name) === plainName(b.name));
}

/** Items are { report } as answered by /parse. Reports that name nobody stay on their own. */
export function groupReports(items) {
  const groups = [];
  // Numbered reports first, so the groups do not depend on which file was read first.
  const numbered = (item) => (item.report.patient.beneficiaryNumber ? 0 : 1);
  for (const item of [...items].sort((a, b) => numbered(a) - numbered(b))) {
    const { patient, suggestedPersonId } = item.report;
    const group = groups.find(
      (members) =>
        members.some(
          (m) =>
            (suggestedPersonId && m.report.suggestedPersonId === suggestedPersonId) ||
            samePatient(m.report.patient, patient),
        ) && !members.some((m) => conflict(m.report.patient, patient)),
    );
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

/** What the group's reports say about the patient; labs print different fields. */
export function patientOf(group) {
  const first = (field) => group.map((i) => i.report.patient[field]).find(Boolean) ?? null;
  return { name: first('name'), birthDate: first('birthDate'), beneficiaryNumber: first('beneficiaryNumber') };
}

/** The person the group is saved to: a person's id, NEW, or '' when there is nothing to go on. */
export function choiceFor(group, people) {
  const patient = patientOf(group);
  return (
    group.find((i) => i.savedTo)?.savedTo ??
    group.find((i) => i.choice !== undefined)?.choice ??
    group.find((i) => i.report.suggestedPersonId)?.report.suggestedPersonId ??
    people.find((p) => samePatient(p, patient))?.id ??
    (patient.name ? NEW : '')
  );
}

/** Only 'ready' reports are saved together; a warning has to be accepted one report at a time. */
export function statusOf(item, choice) {
  if (item.savedTo) return 'saved';
  if (item.alreadyFor === choice || item.report.savedFor.includes(choice)) return 'already';
  if (!item.report.collectedOn) return 'noDate';
  return item.report.warnings.length > 0 ? 'warnings' : 'ready';
}
