import {createElement, type Ref} from 'react';

type SaveFeedback = {
  dirty: boolean;
  pending: boolean;
  confirmed?: boolean;
  uncertain?: boolean;
  message?: string;
  successDetail?: string;
  feedbackRef?: Ref<HTMLParagraphElement>;
};

/** Present existing save state without starting saves or changing retry receipts. */
export function saveFeedback({dirty,pending,confirmed=false,uncertain=false,message='',successDetail,feedbackRef}:SaveFeedback) {
  const error=!pending&&(uncertain||!!message&&!confirmed);
  const status=pending?'Saving…':uncertain?'Couldn’t confirm save — Retry':dirty?'Unsaved changes':confirmed?'Saved':message?'Check these details':'';
  if(!status)return null;
  const detail=pending?'':error?message:confirmed&&!dirty?successDetail:'';
  return createElement('p',{
    className:'save-feedback'+(error?' save-feedback-error':''),
    role:error?'alert':'status','aria-live':error?'assertive':'polite',
    ref:feedbackRef,tabIndex:feedbackRef?-1:undefined,
  },createElement('strong',null,status),detail?createElement('span',{className:'save-feedback-detail'},detail):null);
}
