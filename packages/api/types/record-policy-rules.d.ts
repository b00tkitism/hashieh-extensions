export type PolicyScalar = string | number | boolean;
export type PolicyCondition =
  | {field:string;op:"present"|"absent"}
  | ({field:string;op:"eq"|"ne"|"lt"|"lte"|"gt"|"gte"} &
     ({value:PolicyScalar;other?:never}|{other:string;value?:never}));
export interface TransitionTarget {
  to:string;
  roles?: readonly string[];
  when?: readonly PolicyCondition[];
}
export type RuntimeRule =
  | {kind:"require";field:string;when?:readonly PolicyCondition[]}
  | {kind:"allow";field:string;values:readonly PolicyScalar[];when?:readonly PolicyCondition[]}
  | {kind:"check";test:PolicyCondition;when?:readonly PolicyCondition[]}
  | {kind:"transition";field:string;initial:readonly TransitionTarget[];edges:readonly (TransitionTarget&{from:string})[];retired?:readonly string[]}
  | {kind:"approval";fields:readonly string[];relationships?:readonly string[];required:number;reviewers?:readonly string[];when?:readonly PolicyCondition[]};
export interface ScopedPolicy {
  type:string;
  rules:readonly RuntimeRule[];
}
