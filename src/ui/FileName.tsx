/** A file name that may wrap only after "_" or "-" (never mid-word). */
import { Fragment } from "react";

export function FileName({ name }: { name: string }) {
  const parts = name.split(/(?<=[_-])/);
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {p}
          {i < parts.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </>
  );
}
