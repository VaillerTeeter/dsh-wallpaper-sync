/**
 * React is supplied by DSH's browser module table through the factory's
 * `require`. The loader wrapper installs it here before returning the plugin,
 * so UI modules can share createElement without bundling React.
 */
let react = null;
let createElement = null;

export function configureReact(value) {
  if (!value || typeof value.createElement !== 'function') {
    throw new Error('Background image client requires React');
  }
  const { createElement: factory } = value;
  react = value;
  createElement = factory;
}

export function getReact() {
  if (react === null) {
    throw new Error('Background image client React runtime is not configured');
  }
  return react;
}

export function h(...args) {
  if (createElement === null) {
    throw new Error('Background image client React runtime is not configured');
  }
  return createElement(...args);
}
