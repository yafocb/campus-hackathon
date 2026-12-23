import { toast } from './toast'
import { hiddenNote } from '../state/hide'

/** 적은 글을 저장한 뒤에 부른다. 가린 것이 있으면 무엇을 가렸는지 알린다 */
export const tellHidden = () => {
  const note = hiddenNote()
  if (note) toast(note)
}
