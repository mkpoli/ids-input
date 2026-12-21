import { mount } from 'svelte'
import '../fonts/fonts.css'
import './app.css'
import Typeset from './Typeset.svelte'

mount(Typeset, { target: /** @type {HTMLElement} */ (document.getElementById('typeset')) })
