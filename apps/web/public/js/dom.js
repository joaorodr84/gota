// Elements are built node by node, so text from a report can never become markup.
const SVG = 'http://www.w3.org/2000/svg';

function fill(element, attributes, children) {
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'value' || name === 'checked') element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

// What `h` leaves out, so `condition && element` can be written in a list of children.
export const present = (children) => children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);

// `replaceChildren` turns a `false` into the text "false", which is what showed above the menu
// (GOTA-88). Anything that swaps in a list with a `condition && element` in it goes through here.
export const replaceWith = (parent, ...children) => parent.replaceChildren(...present(children));

export const h = (tag, attributes, ...children) => fill(document.createElement(tag), attributes, children);
export const s = (tag, attributes, ...children) => fill(document.createElementNS(SVG, tag), attributes, children);
