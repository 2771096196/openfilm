/** Non-rendering metadata for a bypassed library filter. The active CSS grade remains the source of truth. */
import { gradeFilter, gradeOf, withGrade, type Grade } from '@openfilm/film/page';
export const GRADE_BYPASS_PROP='--openfilm-filter-bypass';
export const GRADE_CLIPBOARD_KEY='openfilm.filter.settings.v1';
export type GradeState={id:string;amount:number;enabled:boolean};
type Read=(property:string)=>string|undefined;
const validId=(id:unknown):id is string=>typeof id==='string'&&id.length<=160&&/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(id);
export function readGradeState(value:unknown):GradeState|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  return validId(v.id)&&typeof v.amount==='number'&&Number.isFinite(v.amount)&&v.amount>=0&&v.amount<=1&&typeof v.enabled==='boolean'?{id:v.id,amount:v.amount,enabled:v.enabled}:null;
}
export function bypassedGrade(value:string|undefined):GradeState|null {
  if(!value||value.length>190)return null;
  const m=/^([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*) (0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/.exec(value.trim());
  return m?readGradeState({id:m[1],amount:Number(m[2]),enabled:false}):null;
}
export function gradeBypassValue(value:GradeState|null):string|null {
  const state=readGradeState(value);return state&&!state.enabled?`${state.id} ${Math.round(state.amount*1e6)/1e6}`:null;
}
export function gradeStateOf(read:Read):GradeState|null {
  const active=gradeOf(read('filter'));
  return active?readGradeState({...active,enabled:true}):bypassedGrade(read(GRADE_BYPASS_PROP));
}
/** A toggle only replaces the library's grade; adjustments, shadows and mask-stroke filters keep their exact order. */
export function withGradeState(read:Read,value:GradeState,grade:Grade):Record<string,string|null> {
  const state=readGradeState(value);if(!state)return {};
  return {filter:withGrade(read('filter'),state.enabled?gradeFilter(state.id,grade,state.amount):null),[GRADE_BYPASS_PROP]:gradeBypassValue(state)};
}
export function withoutGradeState(read:Read):Record<string,string|null> {return {filter:withGrade(read('filter'),null),[GRADE_BYPASS_PROP]:null};}
