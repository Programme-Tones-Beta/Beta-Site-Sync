(() => {
  const guide = document.querySelector('#contact .guide');
  const topics = document.getElementById('topics');
  const answer = document.getElementById('answer');
  const email = document.querySelector('.contact-email').href;
  const options = [
    ['Demo or pricing', 'Try issuing a tool in the demo. For a walkthrough or pricing, tell us how many people and sites you manage.', 'Try the demo', '#demo'],
    ['Android testing', 'Ask for an invitation using your Google Play email. If you have a promo code, join the test and redeem the code before installing. If a price appears, stop and email us.', 'Testing instructions', '#android'],
    ['Account access', 'Open the workspace to sign in or choose Create client account. If you need help, tell us what you see. Never email passwords or verification codes.', 'Open workspace', '/workspace/index.html'],
    ['Technical support', 'Tell us your device, app version and what happened. Leave out passwords and private inventory details.'],
    ['Other enquiry', 'Tell us what you would like to know about SiteSync Tracker. The email link opens a draft for you to review and send.']
  ];
  for (const [topic, message, label, url] of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = topic;
    button.setAttribute('aria-pressed', 'false');
    button.onclick = () => {
      for (const item of topics.children) item.setAttribute('aria-pressed', String(item === button));
      const reply = document.createElement('p');
      reply.textContent = message;
      answer.replaceChildren(reply);
      if (url) {
        const link = document.createElement('a');
        link.href = url;
        link.textContent = label;
        answer.append(link, ' · ');
      }
      const contact = document.createElement('a');
      contact.href = email + '?subject=' + encodeURIComponent('SiteSync Tracker - ' + topic);
      contact.textContent = 'Email the team';
      answer.append(contact);
    };
    topics.append(button);
  }
  guide.hidden = false;
})();
