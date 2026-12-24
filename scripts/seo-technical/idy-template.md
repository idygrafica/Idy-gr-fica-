# Template visual IDY — v1

O Netlify aplica `assets/idy-template.css` ao HTML publicável de **cada URL do sitemap**. Use a classe `container` em páginas internas, `wrap` na loja, `daily-container` no serviço diário. O eixo comum tem largura máxima de 1240 px, margens de 24 px desktop, 16 px em celular e 12 px abaixo de 360 px.

As páginas preservam seu layout específico (vitrine 3D, carrinho, formulários, receituários, fotos, vídeos, CTA, identidade e metadados). Para novas páginas, inclua o caminho no sitemap. Evite CSS que redefina o quadro externo. Não use altura fixa em fotos de documentos; recortes são exclusivos dos elementos que exigem enquadramento especial. 

O build verifica que todos os HTML publicados receberam o template e que os recursos locais de imagem (img, srcset, poster, ícones, metadados e fundos CSS), inclusive variantes, existem, são não vazios e possuem assinatura compatível. Referências externas não são verificadas. A validação de arquivos não substitui testes visuais de celular/desktop nem comprova que uma página tem fotos suficientes.
