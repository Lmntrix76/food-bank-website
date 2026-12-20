/* Opens and closes the navigation menu on small screens. */
function toggleMenu(menuButton, navElement) {
  var isOpen = navElement.classList.toggle('open');
  menuButton.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  menuButton.textContent = isOpen ? '\u2715 Close' : '\u2630 Menu';
}

var menuButton = document.getElementById('menuToggle');
var mainNav = document.getElementById('mainNav');
if (menuButton && mainNav) {
  menuButton.addEventListener('click', function () {
    toggleMenu(menuButton, mainNav);
  });
}
