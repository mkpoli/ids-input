import { mount } from 'svelte'
import '../fonts/fonts.css'
import './app.css'
import IdsDatabases from './IdsDatabases.svelte'

mount(IdsDatabases, { target: /** @type {HTMLElement} */ (document.getElementById('ids-databases')) })
