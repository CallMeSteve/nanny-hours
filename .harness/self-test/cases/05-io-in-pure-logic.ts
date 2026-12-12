import { readFileSync } from 'node:fs';
export const loadRate = (): string => readFileSync('rate.txt', 'utf8');
