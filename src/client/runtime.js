/**
React is supplied by DSH's browser module table through the factory's
`require`. The loader wrapper installs it here before returning the plugin,
so UI modules can share createElement without bundling React.
*/
const runtime = { react: null, createElement: null };

export function configureReact(value) {
  if (!value || typeof value.createElement !== 'function') {
    throw new Error('Background image client requires React');
  }
  const { createElement: factory } = value;
  runtime.react = value;
  runtime.createElement = factory;
}

export function getReact() {
  if (runtime.react === null) {
    throw new Error('Background image client React runtime is not configured');
  }
  return runtime.react;
}

export function h(...args) {
  if (runtime.createElement === null) {
    throw new Error('Background image client React runtime is not configured');
  }
  return runtime.createElement(...args);
}
