declare module 'react-dom' {
  export function flushSync<Result>(callback: () => Result): Result;
}
