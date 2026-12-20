// The short English product name of a website. A site listed in data/names/sites.tsv takes that name. Any other
// site is named from its own words, and only where they match its domain: nothing is translated or made up.
const COMPANY = /\b(public company limited|company limited|co\.?,? ?ltd\.?|pcl\.?|plc\.?|limited|ltd\.?|inc\.?|corporation|official( site| website| store)?|homepage|home)\b\.?/gi;
const LATIN = /[A-Za-z0-9][A-Za-z0-9 &'’.+\-/!]*/g;
const SMALL_WORDS = new Set(['of', 'the', 'and', 'for', 'in']);
// A public body's domain is often an abbreviation or a service name, so a matching word is not enough for it.
const PUBLIC_BODY = /\.(go|mi)\.th$/;

const squash = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const domainLabel = (domain) => squash(domain.replace(/^(www|web|new|shop|m)\./, '').replace(/\.(co|ac|go|or|in|net|mi)\.th$|\.[a-z]+$/, ''));

const clean = (text) => text
  .replace(/https?:\/\/(www\.)?|www\./g, '')
  .replace(COMPANY, ' ')
  .replace(/\(thailand\)/gi, '')
  .replace(/(?<=\w)\.(co\.th|go\.th|or\.th|ac\.th|com|net|org|in\.th|app)\b/gi, '')
  .replace(/\s+/g, ' ')
  .replace(/^[ \-–|:,.()&/@]+|[ \-–|:,.()&/@]+$/g, '');

const candidates = (texts) => texts
  .flatMap((text) => (text ?? '').split(/\s*[|:–—•·»]\s*|\s+-\s+/))
  .flatMap((part) => part.match(LATIN) ?? [])
  .map(clean)
  .filter((part) => part.length > 1 && /[A-Za-z]/.test(part));

const initials = (text, skip) => (text.match(/[A-Za-z0-9]+/g) ?? [])
  .filter((word) => !skip?.has(word.toLowerCase()))
  .map((word) => word[0])
  .join('')
  .toLowerCase();

const capitalised = (text) => {
  if (text !== text.toLowerCase() || text.includes(' ')) return text;
  return text.length > 4 ? text[0].toUpperCase() + text.slice(1) : text.toUpperCase();
};

// The site's own spelling with spaces or capitals reads better than a run-together one.
const best = (list, test) => list.filter(test).sort((a, b) => Number(b.includes(' ')) - Number(a.includes(' '))
  || Number(b !== b.toLowerCase() && b !== b.toUpperCase()) - Number(a !== a.toLowerCase() && a !== a.toUpperCase())
  || a.length - b.length)[0];

// `words` is what the site calls itself: the library's product name and the home page title.
export function siteNameByRule(domain, words) {
  const label = domainLabel(domain);
  // A name that is only the address, as a product with no name of its own is stored, says nothing.
  const own = candidates(words.filter((text) => text?.trim().toLowerCase() !== domain));
  const publicBody = PUBLIC_BODY.test(domain);
  const exact = !publicBody && best(own, (name) => squash(name) === label);
  if (exact) return capitalised(exact);
  const spelledOut = best(own, (name) => label.length >= 2 && name.length <= 40 && [initials(name), initials(name, SMALL_WORDS)].includes(label));
  if (spelledOut) return spelledOut;
  const part = !publicBody && best(own, (name) => {
    const key = squash(name);
    return key.length >= 4 && name.length <= 32
      && ((label.startsWith(key) && key.length >= label.length * 0.5) || (key.startsWith(label) && label.length >= 3));
  });
  return part ? capitalised(part) : domain;
}
