"use client";

import type { ComponentProps } from "react";
import { Text } from "recharts";

type TickProps = ComponentProps<typeof Text> & {
  payload?: { value: string | number };
  index?: number;
  tickFormatter?: (value: string | number, index: number) => string | number;
};

/** Short date/status labels never wrap; axis tick selection still measures their full width. */
export function SingleLineAxisTick({ payload, index = 0, tickFormatter, ...props }: TickProps) {
  const value = payload?.value ?? "";
  return <Text {...props} width={undefined} scaleToFit={false}>
    {tickFormatter ? tickFormatter(value, index) : value}
  </Text>;
}
