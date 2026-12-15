// J. M. Chau, Coimbra. It prints on the same template as LABETO, so only the identity
// differs. It is a lab of its own here because its reference limits differ (other
// methods), and limits are kept per lab.
import { template } from './labeto.js';

export default {
  ...template,
  id: 'chau',
  name: 'J. M. Chau',
  detect: (text) => /J\. ?M\. ?C H A U/.test(text),
};
