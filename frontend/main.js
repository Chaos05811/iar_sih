document.addEventListener('DOMContentLoaded', () => {
  // Custom Cursor Logic
  const cursor = document.getElementById('custom-cursor');
  
  document.addEventListener('mousemove', (e) => {
    cursor.style.left = e.clientX + 'px';
    cursor.style.top = e.clientY + 'px';
  });

  // Add hover effect to interactive elements
  const interactives = document.querySelectorAll('a, button, .sidebar-nav li');
  interactives.forEach(el => {
    el.addEventListener('mouseenter', () => {
      cursor.classList.add('hovering');
    });
    el.addEventListener('mouseleave', () => {
      cursor.classList.remove('hovering');
    });
  });

  // Navigation Logic
  const navLinks = document.querySelectorAll('.sidebar-nav a');
  const sections = document.querySelectorAll('.section');
  const navItems = document.querySelectorAll('.sidebar-nav li');

  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      
      const targetId = link.getAttribute('href').substring(1);
      
      // Update active nav item
      navItems.forEach(item => item.classList.remove('active'));
      link.parentElement.classList.add('active');

      // Update active section
      sections.forEach(section => {
        if (section.id === targetId) {
          section.classList.remove('hidden');
          // Add a small delay for entry animation effect
          setTimeout(() => {
            section.style.opacity = '1';
            section.style.transform = 'translateY(0)';
          }, 50);
        } else {
          section.style.opacity = '0';
          section.style.transform = 'translateY(20px)';
          setTimeout(() => {
            section.classList.add('hidden');
          }, 500); // Wait for transition
        }
      });
    });
  });

  // Glitch Text Effect
  const glitchText = document.querySelector('.glitch-text');
  setInterval(() => {
    glitchText.style.transform = `translate(${Math.random() * 4 - 2}px, ${Math.random() * 4 - 2}px)`;
    setTimeout(() => {
      glitchText.style.transform = 'translate(0, 0)';
    }, 50);
  }, 2000);
});
