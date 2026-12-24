# pic.sh name ratio refs
cd /tmp/meshy; export NODE_USE_ENV_PROXY=1; S=/mnt/project-files/opening/town/sheets
[ -s $S/$1.png ] && exit
timeout 280 npm exec --yes --package=meshy-cli@0.4.0 -- meshy image-to-image create --prompt "$(cat $S/$1.txt)" --reference-image-urls $3 --aspect-ratio $2 --data '{"ai_model":"gpt-image-2-6-sunburst"}' > p-$1.json 2>p-$1.err
u=$(grep -o 'https://assets[^"]*\.png?[^"]*' p-$1.json | tail -1); [ -n "$u" ] && curl -s "$u" -o p-$1.png && cp p-$1.png $S/$1.png && echo "$1 ok" || { echo "$1 FAILED"; tail -c 300 p-$1.err; }
