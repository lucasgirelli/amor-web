// Ponte para o index.html antigo (antes da 1.3.1): pega o novo e recarrega.
if (sessionStorage.getItem('amor-web-ponte') !== '1') { sessionStorage.setItem('amor-web-ponte', '1'); fetch('./', { cache: 'reload' }).catch(() => {}).finally(() => location.reload()); }
