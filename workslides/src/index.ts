/** @module office/workslides */
import { mountEditor } from '../../shared/editor.js';
mountEditor('pptx');
import { prepareLocalDocument } from '../../shared/cowasm.js';

export const prepareImpress = prepareLocalDocument.bind(null, 'pptx');
