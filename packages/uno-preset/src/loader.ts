import type {Preflight} from 'unocss'

export const loaderAnglePreflight: Preflight = {
  getCSS: () => `
@property --loader-angle-a {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
@property --loader-angle-b {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
@property --loader-angle-c {
  syntax: '<angle>';
  inherits: false;
  initial-value: 180deg;
}
@property --loader-angle-d {
  syntax: '<angle>';
  inherits: false;
  initial-value: 270deg;
}
`,
}
